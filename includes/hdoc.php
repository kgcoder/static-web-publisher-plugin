<?php

if (!defined('ABSPATH')) {
    exit; // Exit if accessed directly
}

function stwbpb_strip_wp_tags($content) {
    // Define the regular expression pattern to match WordPress-specific tags
    $pattern = '/<!--\s*\/?wp:.*?-->/i';
    // Remove the tags from the content
    $content = preg_replace($pattern, '', $content);

    $pattern = '/<\/?figure.*?>/i';

    $content = preg_replace($pattern, '', $content);


    return $content;
}


// Applies WordPress core's text-only transformations: curly quotes, dashes,
// ellipses (wptexturize), smilies and "WordPress" capitalisation. Embedded
// modes get these from the theme's the_content()/the_title(); Reader UI and
// standalone HDOC apply them here so the text matches across modes and
// flinks made in one mode don't break in another. Deliberately not the
// full the_content chain: that would pull in markup other plugins add.
// Each function honours the site's own settings (run_wptexturize filter,
// use_smilies option), so a site that disables them stays consistent.
function stwbpb_apply_core_text_filters($text, $with_smilies) {
    $text = wptexturize($text);
    if ($with_smilies) {
        $text = convert_smilies($text);
    }
    return capital_P_dangit($text);
}

// The post's content for Reader UI and standalone HDOC: raw post_content
// with YouTube embeds simplified, block markup stripped, core text filters
// applied and shortcodes expanded (in the same order as the_content, so
// shortcode output isn't texturized there either).
function stwbpb_get_rendered_post_content($post) {
    $content = $post->post_content;

    $embed_pattern = '/<!-- wp:embed \{"url":"https:\/\/www\.youtube\.com\/(watch\?v=|embed\/)([^"]+)",.*\} -->.*<div class="wp-block-embed__wrapper">\s*(https:\/\/www\.youtube\.com\/(watch\?v=|embed\/)[^<]+)\s*<\/div>.*<!-- \/wp:embed -->/sU';
    $content = preg_replace_callback($embed_pattern, function ($matches) {
        $youtube_id = $matches[2];
        return '<iframe width="560" height="315" src="https://www.youtube.com/embed/' . $youtube_id . '" frameborder="0" allowfullscreen="allowfullscreen"></iframe>';
    }, $content);

    $content = stwbpb_strip_wp_tags($content);
    $content = stwbpb_apply_core_text_filters($content, true);
    return do_shortcode($content);
}

// The post's title with the same core text filters as the_title (no
// smilies there), entities decoded to real characters.
function stwbpb_get_rendered_post_title($post) {
    return stwbpb_decode_entities(stwbpb_apply_core_text_filters($post->post_title, false));
}


function stwbpb_send_hdoc_for_post($post){
    if ($post) {

        $settings = get_option('stwbpb_settings', array()); // Ensure a default empty array

        $permalink = get_permalink($post->ID);


        $title = stwbpb_get_rendered_post_title($post);
        $htmlContent = stwbpb_get_rendered_post_content($post);

        $connections_info = get_post_meta($post->ID, '_static_web_connections_info', true);


        //$finalContent = '<h1>' . $title . "</h1>" .  $htmlContent;

        $panels_escaped = stwbpb_get_panels($post);

        $connectionsSection = '';
        if(!empty($connections_info)){
            $connectionsSection = '<connections>' . PHP_EOL . $connections_info . PHP_EOL . '</connections>';

        }

        $allowed_tags = wp_kses_allowed_html('post'); // Get default allowed tags
        $allowed_tags['iframe'] = array(
            'src'             => true,
            'width'           => true,
            'height'          => true,
            'frameborder'     => true,
            'allowfullscreen' => true,
            'referrerpolicy'  => true,
            'sandbox'         => true
        );

        $panels_allowed_tags = array(
            'panels'          => true,
            'top'             => true,
            'post-nav'        => array(),
            'prev'            => array('href' => true),
            'next'            => array('href' => true),
            'sidebar'         => array('side' => true),
            'search'          => array('action' => true, 'placeholder' => true, 'target' => true),
            'links'           => array('title' => true),
            'recent-comments' => array('title' => true, 'format' => true),
            'comment'         => array('post-href' => true, 'post-title' => true, 'author' => true, 'excerpt' => true),
            'bottom'          => true,
            'comments'        => array('title' => true, 'empty' => true, 'leave-comment-url' => true, 'reply-label' => true, 'leave-comment-label' => true, 'load-more-label' => true),
            'logo'            => array('src' => true, 'href' => true),
            'site-name'       => array('href' => true),
            'a'               => array('href' => true),
            'section'         => array('title' => true),
            'bottom-message'  => array(),
        );


        $connections_allowed_tags = array(
            'connections' =>  array(),
            'doc'  => array('url' => true, 'title' => true),
        );


        header('Content-Type: text/plain');
        echo '<hdoc>' . PHP_EOL  . PHP_EOL;
        echo '<metadata>' . PHP_EOL;
        echo '<title>' . esc_html( stwbpb_decode_entities( $title ) ) . '</title>' . PHP_EOL;
        $rep_policy = stwbpb_get_effective_republishing_policy($post);
        if ($rep_policy === 'explicit_allow') {
            echo '<republishing-policy>allow</republishing-policy>' . PHP_EOL;
        } elseif ($rep_policy === 'prohibit') {
            echo '<republishing-policy>do-not-republish</republishing-policy>' . PHP_EOL;
        }
        echo '</metadata>' . PHP_EOL . PHP_EOL;

        echo wp_kses($panels_escaped,$panels_allowed_tags) . PHP_EOL . PHP_EOL;

        echo '<header>' . PHP_EOL;
        echo '<h1>' . esc_html(stwbpb_decode_entities($title)) . '</h1>' . PHP_EOL;
        if (stwbpb_get_effective_author_display($post) === 'show') {
            $author_id   = get_post_field('post_author', $post->ID);
            $author_name = get_the_author_meta('display_name', $author_id);
            echo '<author>' . esc_html(stwbpb_decode_entities($author_name)) . '</author>' . PHP_EOL;
        }
        if (stwbpb_get_effective_date_display($post) === 'show') {
            $date = get_the_date(get_option('date_format'), $post->ID);
            echo '<date>' . esc_html(stwbpb_decode_entities($date)) . '</date>' . PHP_EOL;
        }
        echo '</header>' . PHP_EOL . PHP_EOL;

        echo '<content>' . wp_kses($htmlContent,$allowed_tags) . '</content>' . PHP_EOL . PHP_EOL; 
            
        echo wp_kses($connectionsSection, $connections_allowed_tags) . PHP_EOL . PHP_EOL;
        echo '</hdoc>';
    } else {
        // Handle post not found
        status_header(404);
        echo 'Page not found';
    }
}







